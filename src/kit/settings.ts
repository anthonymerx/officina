/**
 * A reader's settings for one workshop: the model, its validation, and how it
 * maps onto attributes of <html>. Pure apart from the storage handed in, so the
 * same rules run in tests, in the pre-paint boot script and in the page.
 */

export type Scheme = "light" | "dark";
export type LayerId = "original" | "transliteration" | "translation";
export type MotionChoice = "system" | "full" | "reduced";

/** A colour theme: a named set of token values selected by data-theme. */
export interface ThemeDef {
  readonly id: string;
  readonly label: string;
  readonly scheme: Scheme;
}

/** One layer of the source text that a reader can show or hide. */
export interface ReadingLayer {
  readonly id: LayerId;
  readonly label: string;
  /** A few words of this layer, shown in the panel in its own script. */
  readonly sample?: string;
  readonly lang?: string;
}

export interface ToggleOption {
  readonly id: string;
  readonly label: string;
  readonly type: "toggle";
  readonly default: boolean;
  readonly hint?: string;
}

export interface ChoiceOption {
  readonly id: string;
  readonly label: string;
  readonly type: "choice";
  readonly choices: readonly { readonly value: string; readonly label: string }[];
  readonly default: string;
  readonly hint?: string;
}

export type WorkshopOption = ToggleOption | ChoiceOption;

/** What a workshop registers. Everything but the name is optional. */
export interface KitConfig {
  /** The repository name, used to namespace the stored settings. */
  readonly workshop: string;
  /** Extra themes beyond Light and Dark. */
  readonly themes?: readonly ThemeDef[];
  readonly reading?: readonly ReadingLayer[];
  /** Register an alternative typeface by naming both faces. */
  readonly typeface?: { readonly standard: string; readonly alternative: string };
  readonly sound?: boolean;
  /** False for a page without diagrams: Settings then leaves out the diagram label size. */
  readonly diagrams?: boolean;
  readonly options?: readonly WorkshopOption[];
}

export interface Settings {
  /** "system" or the id of a theme. */
  theme: string;
  /** Index into TEXT_STEPS. */
  text: number;
  /** Index into LABEL_STEPS. */
  labels: number;
  hidden: LayerId[];
  typeface: "standard" | "alternative";
  motion: MotionChoice;
  sound: boolean;
  /** 0 to 1. */
  volume: number;
  options: Record<string, string | boolean>;
}

/** What the device asks for, read from media queries. */
export interface Environment {
  readonly dark: boolean;
  readonly reducedMotion: boolean;
}

export const VERSION = 1;
export const TEXT_STEPS = ["Small", "Standard", "Large", "Largest"] as const;
export const LABEL_STEPS = ["Small", "Standard", "Large", "Largest"] as const;
export const STANDARD_STEP = 1;
export const LAYERS: readonly LayerId[] = ["original", "transliteration", "translation"];
export const BUILTIN_THEMES: readonly ThemeDef[] = [
  { id: "light", label: "Light", scheme: "light" },
  { id: "dark", label: "Dark", scheme: "dark" },
];

export function storageKey(workshop: string): string {
  return `officina:${workshop}:settings:v${VERSION}`;
}

export function themesOf(config: KitConfig): ThemeDef[] {
  const seen = new Set<string>();
  const out: ThemeDef[] = [];
  for (const theme of [...BUILTIN_THEMES, ...(config.themes ?? [])]) {
    if (theme.id === "system" || seen.has(theme.id) || !/^[a-z][a-z0-9-]*$/.test(theme.id)) continue;
    seen.add(theme.id);
    out.push(theme);
  }
  return out;
}

export function defaults(config: KitConfig): Settings {
  const options: Record<string, string | boolean> = {};
  for (const option of config.options ?? []) options[option.id] = option.default;
  return {
    theme: "system",
    text: STANDARD_STEP,
    labels: STANDARD_STEP,
    hidden: [],
    typeface: "standard",
    motion: "system",
    sound: true,
    volume: 0.8,
    options,
  };
}

function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === "object" && value !== null && !Array.isArray(value);
}

function step(value: unknown, fallback: number, count: number): number {
  return Number.isInteger(value) && (value as number) >= 0 && (value as number) < count
    ? (value as number)
    : fallback;
}

/** Any stored or received value, made valid for this workshop; unknown parts fall back to defaults. */
export function sanitize(raw: unknown, config: KitConfig): Settings {
  const base = defaults(config);
  if (!isRecord(raw)) return base;
  const themeIds = new Set(themesOf(config).map((theme) => theme.id));
  const layers = (config.reading ?? []).map((layer) => layer.id);
  let hidden = Array.isArray(raw.hidden)
    ? LAYERS.filter((id) => layers.includes(id) && (raw.hidden as unknown[]).includes(id))
    : [];
  // A reader can't hide every layer: the source would vanish with no visible way back.
  if (layers.length > 0 && hidden.length >= layers.length) hidden = [];
  const options: Record<string, string | boolean> = { ...base.options };
  const rawOptions = isRecord(raw.options) ? raw.options : {};
  for (const option of config.options ?? []) {
    const value = rawOptions[option.id];
    if (option.type === "toggle" && typeof value === "boolean") options[option.id] = value;
    if (option.type === "choice" && option.choices.some((choice) => choice.value === value))
      options[option.id] = value as string;
  }
  const volume = typeof raw.volume === "number" && Number.isFinite(raw.volume) ? raw.volume : base.volume;
  return {
    theme: typeof raw.theme === "string" && themeIds.has(raw.theme) ? raw.theme : "system",
    text: step(raw.text, base.text, TEXT_STEPS.length),
    labels: step(raw.labels, base.labels, LABEL_STEPS.length),
    hidden,
    typeface: config.typeface && raw.typeface === "alternative" ? "alternative" : "standard",
    motion: raw.motion === "full" || raw.motion === "reduced" ? raw.motion : "system",
    sound: typeof raw.sound === "boolean" ? raw.sound : base.sound,
    volume: Math.min(1, Math.max(0, volume)),
    options,
  };
}

/** The concrete theme and motion once "system" is answered by the device. */
export function resolve(
  settings: Settings,
  config: KitConfig,
  env: Environment,
): { theme: string; scheme: Scheme; motion: "full" | "reduced" } {
  const all = themesOf(config);
  const chosen = all.find((theme) => theme.id === settings.theme);
  const theme = chosen ?? (env.dark ? BUILTIN_THEMES[1] : BUILTIN_THEMES[0]);
  const motion = settings.motion === "system" ? (env.reducedMotion ? "reduced" : "full") : settings.motion;
  return { theme: theme?.id ?? "light", scheme: theme?.scheme ?? "light", motion };
}

/**
 * The attributes <html> carries for these settings; null means "remove".
 * The boot script in boot.ts must produce exactly the same map (tests check it).
 */
export function attributes(
  settings: Settings,
  config: KitConfig,
  env: Environment,
): Record<string, string | null> {
  const resolved = resolve(settings, config, env);
  const out: Record<string, string | null> = {
    "data-theme": resolved.theme,
    "data-scheme": resolved.scheme,
    "data-motion": resolved.motion,
    "data-kit-text": String(settings.text),
    "data-kit-labels": String(settings.labels),
    "data-kit-hide": settings.hidden.length ? settings.hidden.join(" ") : null,
    "data-kit-typeface": settings.typeface === "alternative" ? "alternative" : null,
  };
  for (const option of config.options ?? [])
    out[`data-opt-${option.id}`] = String(settings.options[option.id]);
  return out;
}

/** The part of localStorage the kit uses; storage that throws is treated as absent. */
export type KeyValueStorage = Pick<Storage, "getItem" | "setItem" | "removeItem">;

export function load(storage: KeyValueStorage | null, config: KitConfig): Settings {
  try {
    const text = storage?.getItem(storageKey(config.workshop));
    return sanitize(text ? JSON.parse(text) : null, config);
  } catch {
    return defaults(config);
  }
}

/** Writes only what differs from the defaults, so a later default change reaches readers who never chose. */
export function save(storage: KeyValueStorage | null, config: KitConfig, settings: Settings): void {
  const base = defaults(config);
  const changed: Record<string, unknown> = {};
  for (const key of Object.keys(base) as (keyof Settings)[]) {
    if (JSON.stringify(settings[key]) !== JSON.stringify(base[key])) changed[key] = settings[key];
  }
  try {
    if (Object.keys(changed).length === 0) storage?.removeItem(storageKey(config.workshop));
    else storage?.setItem(storageKey(config.workshop), JSON.stringify(changed));
  } catch {
    // Storage full, blocked or private: the choice still applies to this visit.
  }
}

export type Listener = (settings: Settings) => void;

export interface SettingsStore {
  readonly config: KitConfig;
  get(): Settings;
  set(patch: Partial<Settings>): void;
  reset(): void;
  /** Re-read storage, e.g. after another tab changed it. */
  reload(): void;
  subscribe(listener: Listener): () => void;
}

export function createStore(config: KitConfig, storage: KeyValueStorage | null): SettingsStore {
  let current = load(storage, config);
  const listeners = new Set<Listener>();
  const emit = () => {
    for (const listener of listeners) listener(current);
  };
  return {
    config,
    get: () => current,
    set(patch) {
      current = sanitize({ ...current, ...patch }, config);
      save(storage, config, current);
      emit();
    },
    reset() {
      current = defaults(config);
      save(storage, config, current);
      emit();
    },
    reload() {
      current = load(storage, config);
      emit();
    },
    subscribe(listener) {
      listeners.add(listener);
      return () => listeners.delete(listener);
    },
  };
}
