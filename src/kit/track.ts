/**
 * The geometry of direct manipulation, without the DOM: a Track maps between a
 * scalar value and a position, so a pointer position becomes a value and a key
 * press becomes the next value. Tested in tests/track.test.ts.
 */

export interface Point {
  readonly x: number;
  readonly y: number;
}

export interface Track {
  readonly min: number;
  readonly max: number;
  readonly step: number;
  /** Values wrap from max back to min (an angle all the way round). */
  readonly wrap?: boolean;
  /**
   * Relative tracks turn pointer movement into a change of value (turning a solid);
   * absolute tracks put the value where the pointer is (a peg on a cord).
   */
  readonly relative?: boolean;
  /** The value for a pointer position: in the drag space for absolute tracks, client pixels for relative ones. */
  project(point: Point, grab: { readonly value: number; readonly point: Point }): number;
  /** Where a value sits in the drag space; absolute tracks only. */
  position?(value: number): Point;
}

export function clampValue(value: number, track: Pick<Track, "min" | "max" | "wrap">): number {
  if (!Number.isFinite(value)) return track.min;
  if (track.wrap) {
    const span = track.max - track.min;
    return ((((value - track.min) % span) + span) % span) + track.min;
  }
  return Math.min(track.max, Math.max(track.min, value));
}

/** Rounds to the track's step, counted from its minimum, without float dust. */
export function quantize(value: number, track: Pick<Track, "min" | "step">): number {
  if (track.step <= 0) return value;
  const steps = Math.round((value - track.min) / track.step);
  return Number((track.min + steps * track.step).toPrecision(12));
}

/** The nearest snap value within detent, else the value itself: a small catch at the source's marks. */
export function snapValue(value: number, snaps: readonly number[] = [], detent = 0): number {
  let best = value;
  let distance = detent;
  for (const snap of snaps) {
    const d = Math.abs(snap - value);
    if (d <= distance) {
      best = snap;
      distance = d;
    }
  }
  return best;
}

export type Key =
  | "ArrowRight"
  | "ArrowUp"
  | "ArrowLeft"
  | "ArrowDown"
  | "PageUp"
  | "PageDown"
  | "Home"
  | "End";

export const KEYS: readonly Key[] = [
  "ArrowRight",
  "ArrowUp",
  "ArrowLeft",
  "ArrowDown",
  "PageUp",
  "PageDown",
  "Home",
  "End",
];

/**
 * The value a control takes for an input: clamped, then caught by a mark within detent
 * (pointer input only, so arrow keys can always step off a mark), else rounded to the step.
 * Snapping looks at the raw value: rounding first could carry it out of a mark's catch.
 */
export function resolveValue(
  next: number,
  track: Track,
  via: "pointer" | "keyboard",
  snaps: readonly number[] = [],
  detent = 0,
): number {
  const raw = clampValue(next, track);
  const caught = via === "pointer" ? snapValue(raw, snaps, detent) : raw;
  return clampValue(caught !== raw ? caught : quantize(raw, track), track);
}

/** The largest value a track can hold: on a wrapping track max is min again (360° is 0°). */
export function topValue(track: Pick<Track, "min" | "max" | "step" | "wrap">): number {
  return track.wrap ? quantize(track.max - (track.step || 0), track) : track.max;
}

/** The value after a key press: arrows move one step, Shift or Page keys ten, Home and End go to the limits. */
export function keyValue(value: number, key: Key, track: Track, big = false): number {
  if (key === "Home") return track.min;
  if (key === "End") return topValue(track);
  const steps = key === "PageUp" || key === "PageDown" || big ? 10 : 1;
  const sign = key === "ArrowRight" || key === "ArrowUp" || key === "PageUp" ? 1 : -1;
  return clampValue(quantize(value + sign * steps * track.step, track), track);
}

/** A value along the segment from a to b: min at a, max at b. */
export function lineTrack(a: Point, b: Point, min: number, max: number, step: number): Track {
  const dx = b.x - a.x;
  const dy = b.y - a.y;
  const length2 = dx * dx + dy * dy || 1;
  return {
    min,
    max,
    step,
    project(p) {
      const t = ((p.x - a.x) * dx + (p.y - a.y) * dy) / length2;
      return min + Math.min(1, Math.max(0, t)) * (max - min);
    },
    position(value) {
      const t = (value - min) / (max - min || 1);
      return { x: a.x + t * dx, y: a.y + t * dy };
    },
  };
}

/** An angle in degrees around center (0 along +x, increasing clockwise on screen, as in SVG). */
export function circleTrack(
  center: Point,
  radius: number,
  min = 0,
  max = 360,
  step = 1,
  wrap = min === 0 && max === 360,
): Track {
  return {
    min,
    max,
    step,
    wrap,
    project(p) {
      const angle = (Math.atan2(p.y - center.y, p.x - center.x) * 180) / Math.PI;
      const full = ((angle % 360) + 360) % 360;
      if (wrap) return clampValue(full, { min, max, wrap });
      // Outside an arc, take whichever end is nearer round the circle.
      if (full >= min && full <= max) return full;
      const toMin = Math.min(Math.abs(full - min), 360 - Math.abs(full - min));
      const toMax = Math.min(Math.abs(full - max), 360 - Math.abs(full - max));
      return toMin <= toMax ? min : max;
    },
    position(value) {
      const r = (value * Math.PI) / 180;
      return { x: center.x + radius * Math.cos(r), y: center.y + radius * Math.sin(r) };
    },
  };
}

/** Any path a value follows, given its position function: the nearest sampled value, refined by bisection. */
export function pathTrack(
  position: (value: number) => Point,
  min: number,
  max: number,
  step: number,
  samples = 256,
): Track {
  const distance2 = (v: number, p: Point) => {
    const q = position(v);
    return (q.x - p.x) ** 2 + (q.y - p.y) ** 2;
  };
  return {
    min,
    max,
    step,
    position,
    project(p) {
      let best = min;
      let bestD = Number.POSITIVE_INFINITY;
      const width = (max - min) / samples;
      for (let i = 0; i <= samples; i++) {
        const v = min + i * width;
        const d = distance2(v, p);
        if (d < bestD) {
          best = v;
          bestD = d;
        }
      }
      // Golden-section search in the bracket around the best sample.
      let lo = Math.max(min, best - width);
      let hi = Math.min(max, best + width);
      const g = (Math.sqrt(5) - 1) / 2;
      for (let i = 0; i < 40; i++) {
        const a = hi - g * (hi - lo);
        const b = lo + g * (hi - lo);
        if (distance2(a, p) < distance2(b, p)) hi = b;
        else lo = a;
      }
      const refined = (lo + hi) / 2;
      return distance2(refined, p) <= bestD ? refined : best;
    },
  };
}

/** Turning: horizontal pointer movement changes the value by perPixel per client pixel. */
export function turnTrack(min: number, max: number, step: number, perPixel: number, wrap = false): Track {
  return {
    min,
    max,
    step,
    wrap,
    relative: true,
    project(p, grab) {
      return grab.value + (p.x - grab.point.x) * perPixel;
    },
  };
}

/** Pulling: movement away from a centre (in client pixels) increases the value by perPixel. */
export function pullTrack(
  center: () => Point,
  min: number,
  max: number,
  step: number,
  perPixel: number,
): Track {
  return {
    min,
    max,
    step,
    relative: true,
    project(p, grab) {
      const c = center();
      const dx = grab.point.x - c.x;
      const dy = grab.point.y - c.y;
      const length = Math.hypot(dx, dy) || 1;
      const outward = ((p.x - grab.point.x) * dx + (p.y - grab.point.y) * dy) / length;
      return grab.value + outward * perPixel;
    },
  };
}
