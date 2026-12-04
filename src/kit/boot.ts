import { type KitConfig, LAYERS, STANDARD_STEP, storageKey, TEXT_STEPS, themesOf } from "./settings";

/**
 * The pre-paint script: an inline <script> at the top of <head> that sets the
 * attributes of <html> from stored settings before the body is parsed, so a
 * reader who chose Dark never sees a flash of Light. It is plain ES2015 source
 * (it runs before any module) and must agree with attributes() in settings.ts;
 * tests/boot.test.ts compares the two across many stored values.
 */
export const BOOT_SOURCE = `function (c, w) {
  var d = w.document.documentElement, s = null, has = Object.prototype.hasOwnProperty;
  try { s = JSON.parse(w.localStorage.getItem(c.k)); } catch (e) {}
  if (!s || typeof s !== "object" || Array.isArray(s)) s = {};
  function q(m) { try { return w.matchMedia(m).matches; } catch (e) { return false; } }
  function step(v) { return typeof v === "number" && v % 1 === 0 && v >= 0 && v < c.n ? v : c.s; }
  var theme = typeof s.theme === "string" && has.call(c.t, s.theme) ? s.theme : q("(prefers-color-scheme: dark)") ? "dark" : "light";
  var hidden = [], i, k, n;
  if (Array.isArray(s.hidden)) for (i = 0; i < c.a.length; i++) if (c.l.indexOf(c.a[i]) >= 0 && s.hidden.indexOf(c.a[i]) >= 0) hidden.push(c.a[i]);
  if (c.l.length && hidden.length >= c.l.length) hidden = [];
  var a = {
    "data-theme": theme,
    "data-scheme": c.t[theme],
    "data-motion": s.motion === "full" || s.motion === "reduced" ? s.motion : q("(prefers-reduced-motion: reduce)") ? "reduced" : "full",
    "data-kit-text": String(step(s.text)),
    "data-kit-labels": String(step(s.labels)),
    "data-kit-hide": hidden.length ? hidden.join(" ") : null,
    "data-kit-typeface": c.f && s.typeface === "alternative" ? "alternative" : null
  };
  var o = s.options && typeof s.options === "object" && !Array.isArray(s.options) ? s.options : {};
  for (k in c.o) if (has.call(c.o, k)) a["data-opt-" + k] = String(c.o[k].indexOf(o[k]) >= 0 ? o[k] : c.d[k]);
  for (n in a) if (has.call(a, n)) { if (a[n] === null) d.removeAttribute(n); else d.setAttribute(n, a[n]); }
}`;

/** The compact, JSON-safe description of a workshop that the boot script needs. */
export function bootConfig(config: KitConfig) {
  const allowed: Record<string, (string | boolean)[]> = {};
  const fallback: Record<string, string | boolean> = {};
  for (const option of config.options ?? []) {
    allowed[option.id] =
      option.type === "toggle" ? [true, false] : option.choices.map((choice) => choice.value);
    fallback[option.id] = option.default;
  }
  return {
    k: storageKey(config.workshop),
    t: Object.fromEntries(themesOf(config).map((theme) => [theme.id, theme.scheme])),
    a: LAYERS,
    l: (config.reading ?? []).map((layer) => layer.id),
    f: Boolean(config.typeface),
    n: TEXT_STEPS.length,
    s: STANDARD_STEP,
    o: allowed,
    d: fallback,
  };
}

/** The complete inline script for a workshop's pages. */
export function bootScript(config: KitConfig): string {
  // "<" is escaped so no value can close the script element early.
  const data = JSON.stringify(bootConfig(config)).replace(/</g, "\\u003c");
  // Each line of BOOT_SOURCE ends a statement, so joining the lines keeps it valid.
  return `(${BOOT_SOURCE.replace(/\n\s*/g, "")})(${data}, window);`;
}
