import { motionReduced } from "./dom";

/**
 * Motion that explains a change, and stops when the reader or the device asks for
 * less: under reduced motion every helper jumps straight to its end state.
 */

export const easeOutCubic = (t: number): number => 1 - (1 - Math.min(1, Math.max(0, t))) ** 3;

export interface TweenOptions {
  readonly from: number;
  readonly to: number;
  /** Milliseconds; 150-400 for an interface change. */
  readonly duration?: number;
  readonly ease?: (t: number) => number;
  readonly onUpdate: (value: number) => void;
}

/** Calls onUpdate from "from" to "to" over the duration (e.g. to move an SVG attribute); resolves at the end. */
export function tween(options: TweenOptions): Promise<void> {
  const { from, to, onUpdate } = options;
  const duration = options.duration ?? 240;
  const ease = options.ease ?? easeOutCubic;
  if (motionReduced() || duration <= 0 || from === to) {
    onUpdate(to);
    return Promise.resolve();
  }
  return new Promise((resolve) => {
    const start = performance.now();
    const frame = (now: number) => {
      const t = (now - start) / duration;
      onUpdate(t >= 1 ? to : from + (to - from) * ease(t));
      if (t >= 1) resolve();
      else requestAnimationFrame(frame);
    };
    requestAnimationFrame(frame);
  });
}

/** Draws a line or path from its start, as if by a pen; returns the animation, or null when motion is reduced. */
export function drawStroke(path: SVGGeometryElement, duration = 600, delay = 0): Animation | null {
  if (motionReduced()) return null;
  const length = path.getTotalLength();
  path.style.strokeDasharray = String(length);
  const animation = path.animate([{ strokeDashoffset: length }, { strokeDashoffset: 0 }], {
    duration,
    delay,
    easing: "cubic-bezier(0.2, 0.7, 0.2, 1)",
    fill: "backwards",
  });
  animation.finished.then(
    () => {
      path.style.strokeDasharray = "";
    },
    () => {},
  );
  return animation;
}

export interface SpringState {
  readonly x: number;
  readonly v: number;
}

export interface SpringParams {
  readonly stiffness: number;
  readonly damping: number;
  readonly mass: number;
}

export const SETTLE: SpringParams = { stiffness: 170, damping: 26, mass: 1 };

/** One step of a damped spring towards target (semi-implicit Euler), dt in seconds. */
export function springStep(
  state: SpringState,
  target: number,
  params: SpringParams,
  dt: number,
): SpringState {
  const force = -params.stiffness * (state.x - target) - params.damping * state.v;
  const v = state.v + (force / params.mass) * dt;
  return { x: state.x + v * dt, v };
}

/** True when a spring has come to rest at target, within a thousandth of the distance it travelled. */
export function springAtRest(state: SpringState, target: number, span: number): boolean {
  const tolerance = Math.max(Math.abs(span) * 1e-3, 1e-6);
  return Math.abs(state.x - target) < tolerance && Math.abs(state.v) < tolerance * 10;
}

export interface SpringOptions {
  readonly from: number;
  readonly to: number;
  readonly velocity?: number;
  readonly params?: SpringParams;
  readonly onUpdate: (value: number) => void;
}

/** Lets a value settle on its target like a weight on a spring (a balance coming to rest). */
export function spring(options: SpringOptions): Promise<void> {
  const { from, to, onUpdate } = options;
  const params = options.params ?? SETTLE;
  if (motionReduced() || from === to) {
    onUpdate(to);
    return Promise.resolve();
  }
  return new Promise((resolve) => {
    let state: SpringState = { x: from, v: options.velocity ?? 0 };
    let last = performance.now();
    const frame = (now: number) => {
      // Fixed substeps keep the spring stable whatever the frame rate.
      let elapsed = Math.min(0.1, (now - last) / 1000);
      last = now;
      while (elapsed > 0) {
        const dt = Math.min(1 / 240, elapsed);
        state = springStep(state, to, params, dt);
        elapsed -= dt;
      }
      if (springAtRest(state, to, to - from)) {
        onUpdate(to);
        resolve();
        return;
      }
      onUpdate(state.x);
      requestAnimationFrame(frame);
    };
    requestAnimationFrame(frame);
  });
}
