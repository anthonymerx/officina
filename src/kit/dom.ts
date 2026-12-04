import {
  attributes,
  createStore,
  type Environment,
  type KeyValueStorage,
  type KitConfig,
  type SettingsStore,
  storageKey,
} from "./settings";

/** Sets or removes each attribute; null removes. */
export function applyAttributes(root: Element, attrs: Record<string, string | null>): void {
  for (const [name, value] of Object.entries(attrs)) {
    if (value === null) root.removeAttribute(name);
    else if (root.getAttribute(name) !== value) root.setAttribute(name, value);
  }
}

export interface KitRuntime {
  readonly store: SettingsStore;
  /** What the device currently asks for. */
  environment(): Environment;
  /** Called after every change of settings or of the device preference. */
  onApply(listener: () => void): () => void;
}

/**
 * Loads this workshop's settings, applies them to <html>, and keeps them applied
 * when the reader changes them, when the device switches light or dark, and when
 * another tab of the same workshop saves a change.
 */
export function startSettings(config: KitConfig, win: Window = window): KitRuntime {
  let storage: KeyValueStorage | null = null;
  try {
    storage = win.localStorage;
  } catch {
    storage = null;
  }
  const store = createStore(config, storage);
  const dark = win.matchMedia("(prefers-color-scheme: dark)");
  const reduced = win.matchMedia("(prefers-reduced-motion: reduce)");
  const environment = (): Environment => ({ dark: dark.matches, reducedMotion: reduced.matches });
  const listeners = new Set<() => void>();
  const root = win.document.documentElement;
  const apply = () => {
    applyAttributes(root, attributes(store.get(), config, environment()));
    const ground = win.getComputedStyle(root).getPropertyValue("--kit-ground").trim();
    const meta = win.document.querySelector('meta[name="theme-color"]');
    if (meta && ground) meta.setAttribute("content", ground);
    for (const listener of listeners) listener();
  };
  store.subscribe(apply);
  dark.addEventListener("change", apply);
  reduced.addEventListener("change", apply);
  win.addEventListener("storage", (event) => {
    if (event.key === storageKey(config.workshop)) store.reload();
  });
  apply();
  return {
    store,
    environment,
    onApply(listener) {
      listeners.add(listener);
      return () => listeners.delete(listener);
    },
  };
}

/**
 * True when motion should be reduced: by the reader's choice in Settings, or, on a page
 * without the settings boot script, by the device's preference.
 */
export function motionReduced(doc: Document = document): boolean {
  const chosen = doc.documentElement.getAttribute("data-motion");
  if (chosen) return chosen === "reduced";
  return doc.defaultView?.matchMedia("(prefers-reduced-motion: reduce)").matches ?? false;
}
