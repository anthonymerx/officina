import { el } from "./panel";
import {
  clampValue,
  KEYS,
  type Key,
  keyValue,
  type Point,
  quantize,
  resolveValue,
  type Track,
  topValue,
} from "./track";

/**
 * Direct manipulation with keyboard parity. Workshops redraw their SVG on every
 * change, so the kit never binds to a drawn mark: it places its own focusable knob
 * in a layer over a stable host element, at the position the workshop's model gives
 * for the value, and moves it whenever the drawing changes.
 */

let live: HTMLElement | null = null;
let liveTimer = 0;

/** Says text through the kit's polite live region (one per page), once keys stop repeating. */
export function announce(text: string): void {
  if (!live?.isConnected) {
    live = el("div", { class: "kit-visually-hidden", "aria-live": "polite", "data-kit-live": "" });
    document.body.append(live);
  }
  const region = live;
  window.clearTimeout(liveTimer);
  liveTimer = window.setTimeout(() => {
    region.textContent = text;
  }, 150);
}

/** A point in an element's own coordinates (SVG user units, or CSS pixels from its corner) on screen. */
export function toClient(space: Element, p: Point): Point {
  if (space instanceof SVGGraphicsElement) {
    const m = space.getScreenCTM();
    if (!m) return p;
    const q = new DOMPoint(p.x, p.y).matrixTransform(m);
    return { x: q.x, y: q.y };
  }
  const r = space.getBoundingClientRect();
  return { x: r.left + p.x, y: r.top + p.y };
}

export function fromClient(space: Element, p: Point): Point {
  if (space instanceof SVGGraphicsElement) {
    const m = space.getScreenCTM();
    if (!m) return p;
    const q = new DOMPoint(p.x, p.y).matrixTransform(m.inverse());
    return { x: q.x, y: q.y };
  }
  const r = space.getBoundingClientRect();
  return { x: p.x - r.left, y: p.y - r.top };
}

/** A layer over host for knobs, kept when the workshop replaces the drawing inside host. */
function layerFor(host: HTMLElement): HTMLElement {
  const existing = [...host.children].find((child) => child.classList.contains("kit-drag-layer"));
  if (existing instanceof HTMLElement) return existing;
  if (getComputedStyle(host).position === "static") host.style.position = "relative";
  const layer = el("div", { class: "kit-drag-layer" });
  host.append(layer);
  return layer;
}

interface CoreOptions {
  readonly label: string;
  readonly clip?: (() => Element | null) | undefined;
  readonly knobClass?: string | undefined;
  readonly anchor: () => Point | null;
  readonly surface?: (() => Element | null) | undefined;
  readonly accept?: ((target: Element) => boolean) | undefined;
  /** A drag began at client point grab; offset moves the pointer onto the knob's centre. */
  readonly grab: (grab: Point, offset: Point) => void;
  readonly drag: (client: Point) => void;
  readonly release: () => void;
}

interface Core {
  readonly knob: HTMLElement;
  place(): void;
  destroy(): void;
}

/** The knob, its placement, and pointer capture for the knob and an optional surface. */
function core(host: HTMLElement, options: CoreOptions): Core {
  const knob = el("div", {
    class: `kit-drag-knob${options.knobClass ? ` ${options.knobClass}` : ""}`,
    tabindex: "0",
    "data-kit-drag": "",
  });
  layerFor(host).append(knob);
  const place = () => {
    const at = options.anchor();
    const box = host.getBoundingClientRect();
    knob.hidden = !at;
    if (!at) return;
    knob.style.left = `${at.x - box.left - host.clientLeft + host.scrollLeft}px`;
    knob.style.top = `${at.y - box.top - host.clientTop + host.scrollTop}px`;
    // A mark scrolled out of a zoomed drawing takes its knob with it (still focusable).
    const clip = options.clip?.()?.getBoundingClientRect();
    const out = !!clip && (at.x < clip.left || at.x > clip.right || at.y < clip.top || at.y > clip.bottom);
    knob.classList.toggle("kit-drag-offstage", out);
  };

  let active: { id: number; offset: Point } | null = null;
  const start = (event: PointerEvent, from: Element, onKnob: boolean) => {
    if (event.pointerType === "mouse" && event.button !== 0) return;
    event.preventDefault();
    knob.focus({ preventScroll: true });
    try {
      from.setPointerCapture(event.pointerId);
    } catch {
      // Synthetic pointers can't be captured; their moves still arrive.
    }
    const client = { x: event.clientX, y: event.clientY };
    // Grabbing the knob off-centre must not make the value jump to the pointer.
    const at = onKnob ? options.anchor() : null;
    const offset = at ? { x: at.x - client.x, y: at.y - client.y } : { x: 0, y: 0 };
    active = { id: event.pointerId, offset };
    knob.classList.add("kit-dragging");
    host.classList.add("kit-drag-active");
    options.grab(client, offset);
  };
  const move = (event: PointerEvent) => {
    if (!active || event.pointerId !== active.id) return;
    options.drag({ x: event.clientX + active.offset.x, y: event.clientY + active.offset.y });
  };
  const end = (event: PointerEvent) => {
    if (!active || event.pointerId !== active.id) return;
    active = null;
    knob.classList.remove("kit-dragging");
    host.classList.remove("kit-drag-active");
    options.release();
  };
  knob.addEventListener("pointerdown", (event) => start(event, knob, true));
  knob.addEventListener("pointermove", move);
  knob.addEventListener("pointerup", end);
  knob.addEventListener("pointercancel", end);

  // The surface is found again at every press, so a surface the workshop redraws keeps working.
  const surfaceDown = (event: PointerEvent) => {
    const surface = options.surface?.();
    const target = event.target as Element | null;
    if (!surface || !target || knob.contains(target) || !surface.contains(target)) return;
    if (options.accept && !options.accept(target)) return;
    start(event, host, false);
  };
  if (options.surface) {
    host.addEventListener("pointerdown", surfaceDown);
    host.addEventListener("pointermove", move);
    host.addEventListener("pointerup", end);
    host.addEventListener("pointercancel", end);
  }

  const observer = new MutationObserver((records) => {
    if (records.some((r) => !(r.target instanceof Element && r.target.closest(".kit-drag-layer")))) place();
  });
  observer.observe(host, { childList: true, subtree: true });
  const resize = new ResizeObserver(() => place());
  resize.observe(host);
  window.addEventListener("scroll", place, true);
  window.addEventListener("resize", place);
  return {
    knob,
    place,
    destroy() {
      observer.disconnect();
      resize.disconnect();
      window.removeEventListener("scroll", place, true);
      window.removeEventListener("resize", place);
      host.removeEventListener("pointerdown", surfaceDown);
      host.removeEventListener("pointermove", move);
      host.removeEventListener("pointerup", end);
      host.removeEventListener("pointercancel", end);
      knob.remove();
    },
  };
}

export interface DragOptions {
  readonly track: Track;
  readonly value: number;
  /** The control's accessible name, e.g. "Cord grip". */
  readonly label: string;
  /** The element whose coordinates an absolute track uses, usually the drawing's <svg>; read on every use. */
  readonly space?: () => Element | null;
  /** Where the knob sits, in client pixels. Default: track.position(value) through space. */
  readonly anchor?: () => Point | null;
  /** An element on which a drag may also start anywhere (turning a solid). */
  readonly surface?: () => Element | null;
  /** Which presses on the surface start this drag. Default: all. */
  readonly accept?: (target: Element) => boolean;
  /** The visible area of a scrolling drawing; the knob hides while its mark is outside it. */
  readonly clip?: () => Element | null;
  readonly valueText?: (value: number) => string;
  /** Values that catch the drag when it passes within detent of them (the source's marks). */
  readonly snaps?: readonly number[];
  readonly detent?: number;
  /** A class for the knob, so a workshop can draw it (e.g. "kit-knob-turn"). */
  readonly knobClass?: string;
  readonly onInput?: (value: number, via: "pointer" | "keyboard") => void;
  readonly onCommit?: (value: number) => void;
}

export interface Draggable<V = number> {
  readonly knob: HTMLElement;
  get(): V;
  /** Sets the value from outside (another control) without calling onInput. */
  set(value: V): void;
  /** Moves the knob to the drawing; also runs by itself when host's children change. */
  refresh(): void;
  destroy(): void;
}

/**
 * Makes a value draggable: a slider knob over the drawing, keyboard steps, snapping
 * and an announcement when a drag ends. host must be an element the workshop does
 * not rewrite (a wrapper around the drawing).
 */
export function draggable(host: HTMLElement, options: DragOptions): Draggable {
  const { track } = options;
  const text = options.valueText ?? ((v: number) => String(v));
  let value = clampValue(options.value, track);
  let grabbed = { value, client: { x: 0, y: 0 }, space: { x: 0, y: 0 } };
  const anchor = () => {
    if (options.anchor) return options.anchor();
    const space = options.space?.();
    return space && track.position ? toClient(space, track.position(value)) : null;
  };
  const update = (next: number, via: "pointer" | "keyboard") => {
    const v = resolveValue(next, track, via, options.snaps, options.detent);
    if (v === value) return;
    value = v;
    reflect();
    options.onInput?.(value, via);
    c.place();
  };
  const c = core(host, {
    label: options.label,
    clip: options.clip,
    knobClass: options.knobClass,
    anchor,
    surface: options.surface,
    accept: options.accept,
    grab(client, offset) {
      const space = options.space?.();
      const at = { x: client.x + offset.x, y: client.y + offset.y };
      grabbed = { value, client, space: space ? fromClient(space, at) : at };
    },
    drag(client) {
      if (track.relative) {
        update(track.project(client, { value: grabbed.value, point: grabbed.client }), "pointer");
        return;
      }
      const space = options.space?.();
      if (space)
        update(
          track.project(fromClient(space, client), { value: grabbed.value, point: grabbed.space }),
          "pointer",
        );
    },
    release() {
      options.onCommit?.(value);
      announce(`${options.label}: ${text(value)}`);
    },
  });
  const { knob } = c;
  knob.setAttribute("role", "slider");
  knob.setAttribute("aria-label", options.label);
  knob.setAttribute("aria-valuemin", String(track.min));
  knob.setAttribute("aria-valuemax", String(topValue(track)));
  const reflect = () => {
    knob.setAttribute("aria-valuenow", String(value));
    knob.setAttribute("aria-valuetext", text(value));
  };
  knob.addEventListener("keydown", (event) => {
    if (!KEYS.includes(event.key as Key)) return;
    event.preventDefault();
    update(keyValue(value, event.key as Key, track, event.shiftKey), "keyboard");
    options.onCommit?.(value);
  });
  reflect();
  c.place();
  return {
    knob,
    get: () => value,
    set(next) {
      value = clampValue(next, track);
      reflect();
      c.place();
    },
    refresh: c.place,
    destroy: c.destroy,
  };
}

export interface Region {
  readonly x: number;
  readonly y: number;
  readonly width: number;
  readonly height: number;
}

export interface PointOptions {
  readonly region: Region;
  readonly value: Point;
  readonly step: number;
  readonly label: string;
  readonly space: () => Element | null;
  readonly valueText?: (value: Point) => string;
  readonly onInput?: (value: Point, via: "pointer" | "keyboard") => void;
  readonly onCommit?: (value: Point) => void;
}

/** A point moved anywhere inside a rectangle of the drawing; arrow keys move it in two dimensions. */
export function draggablePoint(host: HTMLElement, options: PointOptions): Draggable<Point> {
  const { region, step } = options;
  const fit = (v: number, min: number, size: number) =>
    clampValue(quantize(v, { min, step }), { min, max: min + size });
  const fix = (p: Point): Point => ({
    x: fit(p.x, region.x, region.width),
    y: fit(p.y, region.y, region.height),
  });
  let value = fix(options.value);
  const text = options.valueText ?? ((p: Point) => `${p.x}, ${p.y}`);
  const anchor = () => {
    const space = options.space();
    return space ? toClient(space, value) : null;
  };
  const describe = () => c.knob.setAttribute("aria-label", `${options.label}: ${text(value)}`);
  const update = (next: Point, via: "pointer" | "keyboard") => {
    const p = fix(next);
    if (p.x === value.x && p.y === value.y) return;
    value = p;
    describe();
    options.onInput?.(value, via);
    c.place();
  };
  const c = core(host, {
    label: options.label,
    anchor,
    grab() {},
    drag(client) {
      const space = options.space();
      if (space) update(fromClient(space, client), "pointer");
    },
    release() {
      options.onCommit?.(value);
      announce(`${options.label}: ${text(value)}`);
    },
  });
  const { knob } = c;
  // No ARIA role moves in two dimensions; an application with a description is the honest one.
  knob.setAttribute("role", "application");
  knob.setAttribute("aria-roledescription", "movable point");
  const help = el(
    "span",
    { class: "kit-visually-hidden", id: `kit-point-${Math.random().toString(36).slice(2, 9)}` },
    "Arrow keys move the point; with Shift, ten steps.",
  );
  knob.append(help);
  knob.setAttribute("aria-describedby", help.id);
  knob.addEventListener("keydown", (event) => {
    const d = (
      { ArrowRight: [1, 0], ArrowLeft: [-1, 0], ArrowUp: [0, -1], ArrowDown: [0, 1] } as Record<
        string,
        [number, number]
      >
    )[event.key];
    if (!d) return;
    event.preventDefault();
    const n = (event.shiftKey ? 10 : 1) * step;
    update({ x: value.x + d[0] * n, y: value.y + d[1] * n }, "keyboard");
    options.onCommit?.(value);
    announce(`${options.label}: ${text(value)}`);
  });
  describe();
  c.place();
  return {
    knob,
    get: () => value,
    set(next) {
      value = fix(next);
      describe();
      c.place();
    },
    refresh: c.place,
    destroy: c.destroy,
  };
}
