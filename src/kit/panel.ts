import type { KitRuntime } from "./dom";
import {
  LABEL_STEPS,
  type LayerId,
  type Settings,
  TEXT_STEPS,
  type ThemeDef,
  themesOf,
  type WorkshopOption,
} from "./settings";

type Child = Node | string | null | undefined | false;

/** A small element builder: no innerHTML, so text is never parsed as markup. */
export function el<K extends keyof HTMLElementTagNameMap>(
  tag: K,
  attrs: Record<string, string | boolean | undefined> = {},
  ...children: Child[]
): HTMLElementTagNameMap[K] {
  const node = document.createElement(tag);
  for (const [name, value] of Object.entries(attrs)) {
    if (value === true) node.setAttribute(name, "");
    else if (typeof value === "string") node.setAttribute(name, value);
  }
  for (const child of children) if (child) node.append(child);
  return node;
}

const SVG = "http://www.w3.org/2000/svg";

function gear(): SVGSVGElement {
  const svg = document.createElementNS(SVG, "svg");
  svg.setAttribute("viewBox", "0 0 24 24");
  svg.setAttribute("aria-hidden", "true");
  svg.setAttribute("class", "kit-gear");
  const path = document.createElementNS(SVG, "path");
  // Eight teeth around a ring: drawn, not taken from an icon set.
  path.setAttribute(
    "d",
    "M10.3 2h3.4l.5 2.6 1.9.8 2.2-1.5 2.4 2.4-1.5 2.2.8 1.9 2.6.5v3.4l-2.6.5-.8 1.9 1.5 2.2-2.4 2.4-2.2-1.5-1.9.8-.5 2.6h-3.4l-.5-2.6-1.9-.8-2.2 1.5-2.4-2.4 1.5-2.2-.8-1.9L2 13.7v-3.4l2.6-.5.8-1.9-1.5-2.2 2.4-2.4 2.2 1.5 1.9-.8zM12 8.6a3.4 3.4 0 1 0 0 6.8 3.4 3.4 0 0 0 0-6.8z",
  );
  path.setAttribute("fill-rule", "evenodd");
  svg.append(path);
  return svg;
}

let counter = 0;
const uid = (name: string) => `kit-${name}-${++counter}`;

function radioGroup<T extends string | number>(
  legend: string,
  name: string,
  items: readonly { value: T; label: Node | string; title?: string }[],
  current: T,
  onPick: (value: T) => void,
  className: string,
): HTMLFieldSetElement {
  const group = el("fieldset", { class: `kit-group ${className}` }, el("legend", {}, legend));
  const row = el("div", { class: "kit-choices" });
  for (const item of items) {
    const input = el("input", { type: "radio", name, value: String(item.value) });
    input.checked = item.value === current;
    input.addEventListener("change", () => {
      if (input.checked) onPick(item.value);
    });
    row.append(el("label", { class: "kit-choice", title: item.title }, input, item.label));
  }
  group.append(row);
  return group;
}

function swatch(theme: ThemeDef | null): HTMLElement {
  if (!theme) {
    return el(
      "span",
      { class: "kit-swatch kit-swatch-split", "aria-hidden": "true" },
      el("span", { "data-theme": "light", "data-scheme": "light" }, el("i"), el("b")),
      el("span", { "data-theme": "dark", "data-scheme": "dark" }, el("i"), el("b")),
    );
  }
  return el(
    "span",
    { class: "kit-swatch", "aria-hidden": "true", "data-theme": theme.id, "data-scheme": theme.scheme },
    el("span", {}, el("i"), el("b")),
  );
}

export interface SettingsPanel {
  readonly button: HTMLButtonElement;
  readonly dialog: HTMLDialogElement;
  open(): void;
  close(): void;
}

/**
 * Mounts the Settings button into host and the panel (a modal <dialog>) into
 * the body. Every change applies at once and is saved in this browser. The panel
 * uses only div, heading, fieldset and form elements, so a workshop's own rules
 * for header, footer, section or nav never reach inside it.
 */
export function mountSettings(host: HTMLElement, kit: KitRuntime): SettingsPanel {
  const { store } = kit;
  const config = store.config;
  const titleId = uid("title");
  const button = el(
    "button",
    { type: "button", class: "kit-settings-button", "aria-haspopup": "dialog" },
    gear(),
    el("span", {}, "Settings"),
  );
  const dialog = el("dialog", { class: "kit-settings", "aria-labelledby": titleId });
  dialog.id = uid("settings");
  button.setAttribute("aria-controls", dialog.id);
  const status = el("p", { class: "kit-status", role: "status" });
  const body = el("div", { class: "kit-settings-body" });
  const close = el(
    "button",
    { type: "button", class: "kit-close", "aria-label": "Close settings" },
    el("span", { "aria-hidden": "true" }, "×"),
  );
  const reset = el("button", { type: "button", class: "kit-reset" }, "Reset to defaults");
  dialog.append(
    el(
      "div",
      { class: "kit-settings-sheet" },
      el("div", { class: "kit-settings-head" }, el("h2", { id: titleId }, "Settings"), close),
      body,
      el(
        "div",
        { class: "kit-settings-foot" },
        reset,
        el("p", { class: "kit-note" }, "Saved in this browser only."),
        status,
      ),
    ),
  );

  const set = (patch: Partial<Settings>) => {
    status.textContent = "";
    store.set(patch);
  };

  const render = () => {
    const s = store.get();
    const env = kit.environment();
    const name = (key: string) => `${dialog.id}-${key}`;
    const sections: HTMLElement[] = [];

    const themes = themesOf(config);
    const appearance = el("div", { class: "kit-section" }, el("h3", {}, "Appearance"));
    appearance.append(
      radioGroup(
        "Theme",
        name("theme"),
        [
          {
            value: "system",
            label: el("span", { class: "kit-choice-body" }, swatch(null), el("span", {}, "System")),
            title: `Follows this device, now ${env.dark ? "dark" : "light"}`,
          },
          ...themes.map((theme) => ({
            value: theme.id,
            label: el("span", { class: "kit-choice-body" }, swatch(theme), el("span", {}, theme.label)),
          })),
        ],
        s.theme,
        (theme) => set({ theme }),
        "kit-themes",
      ),
      radioGroup(
        "Text size",
        name("text"),
        TEXT_STEPS.map((label, index) => ({
          value: index,
          label: el(
            "span",
            { class: "kit-choice-body" },
            el("span", { class: `kit-sample kit-step-${index}`, "aria-hidden": "true" }, "Aa"),
            el("span", { class: "kit-visually-hidden" }, label),
          ),
          title: label,
        })),
        s.text,
        (text) => set({ text }),
        "kit-steps",
      ),
    );
    if (config.diagrams !== false) {
      appearance.append(
        radioGroup(
          "Diagram labels",
          name("labels"),
          LABEL_STEPS.map((label, index) => ({
            value: index,
            label: el(
              "span",
              { class: "kit-choice-body" },
              el("span", { class: `kit-label-sample kit-step-${index}`, "aria-hidden": "true" }, "12"),
              el("span", { class: "kit-visually-hidden" }, label),
            ),
            title: label,
          })),
          s.labels,
          (labels) => set({ labels }),
          "kit-steps",
        ),
      );
    }
    sections.push(appearance);

    const layers = config.reading ?? [];
    if (layers.length || config.typeface) {
      const reading = el("div", { class: "kit-section" }, el("h3", {}, "Reading"));
      if (layers.length) {
        const group = el("fieldset", { class: "kit-group kit-layers" }, el("legend", {}, "Show"));
        const shown = layers.filter((layer) => !s.hidden.includes(layer.id));
        for (const layer of layers) {
          const input = el("input", { type: "checkbox", name: name("layers"), value: layer.id });
          input.checked = !s.hidden.includes(layer.id);
          // The last shown layer stays: hiding everything would leave no source to read.
          input.disabled = input.checked && shown.length === 1;
          input.addEventListener("change", () => {
            const hidden = new Set<LayerId>(store.get().hidden);
            if (input.checked) hidden.delete(layer.id);
            else hidden.add(layer.id);
            set({ hidden: [...hidden] });
          });
          group.append(
            el(
              "label",
              { class: "kit-check" },
              input,
              el(
                "span",
                { class: "kit-check-body" },
                el("span", {}, layer.label),
                layer.sample
                  ? el("span", { class: "kit-layer-sample", lang: layer.lang }, layer.sample)
                  : null,
              ),
            ),
          );
        }
        if (layers.length > 1) group.append(el("p", { class: "kit-hint" }, "At least one stays shown."));
        reading.append(group);
      }
      if (config.typeface) {
        reading.append(
          radioGroup(
            "Typeface",
            name("typeface"),
            [
              { value: "standard", label: config.typeface.standard },
              { value: "alternative", label: config.typeface.alternative },
            ],
            s.typeface,
            (typeface) => set({ typeface }),
            "kit-stack",
          ),
        );
      }
      sections.push(reading);
    }

    const motion = el("div", { class: "kit-section" }, el("h3", {}, "Motion"));
    motion.append(
      radioGroup(
        "Animation",
        name("motion"),
        [
          { value: "system", label: `System (now ${env.reducedMotion ? "reduced" : "full"})` },
          { value: "full", label: "Full" },
          { value: "reduced", label: "Reduced" },
        ],
        s.motion,
        (value) => set({ motion: value }),
        "kit-stack",
      ),
    );
    sections.push(motion);

    if (config.sound) {
      const sound = el("div", { class: "kit-section" }, el("h3", {}, "Sound"));
      const on = el("input", { type: "checkbox", name: name("sound") });
      on.checked = s.sound;
      on.addEventListener("change", () => set({ sound: on.checked }));
      const volumeId = uid("volume");
      const volume = el("input", {
        type: "range",
        id: volumeId,
        name: name("volume"),
        min: "0",
        max: "100",
        step: "5",
      });
      volume.value = String(Math.round(s.volume * 100));
      volume.disabled = !s.sound;
      volume.setAttribute("aria-valuetext", `${volume.value}%`);
      volume.addEventListener("change", () => set({ volume: Number(volume.value) / 100 }));
      volume.addEventListener("input", () => volume.setAttribute("aria-valuetext", `${volume.value}%`));
      sound.append(
        el("label", { class: "kit-check" }, on, el("span", { class: "kit-check-body" }, "Sound on")),
        el("label", { class: "kit-range", for: volumeId }, el("span", {}, "Volume"), volume),
      );
      sections.push(sound);
    }

    const options = config.options ?? [];
    if (options.length) {
      const own = el("div", { class: "kit-section" }, el("h3", {}, "This workshop"));
      for (const option of options) own.append(optionControl(option, s, name(`opt-${option.id}`), set));
      sections.push(own);
    }

    const focusedName = (document.activeElement as HTMLInputElement | null)?.name;
    const focusedValue = (document.activeElement as HTMLInputElement | null)?.value;
    const hadFocus = dialog.contains(document.activeElement) && document.activeElement !== close;
    body.replaceChildren(...sections);
    if (hadFocus) {
      // Re-rendering replaces the inputs; keep keyboard focus on the control just used.
      const again = [...body.querySelectorAll<HTMLInputElement>("input")].find(
        (input) => input.name === focusedName && input.value === focusedValue,
      );
      (again ?? body.querySelector<HTMLInputElement>("input:checked"))?.focus();
    }
  };

  const open = () => {
    if (dialog.open) return;
    status.textContent = "";
    render();
    dialog.showModal();
    body.scrollTop = 0;
    body.querySelector<HTMLInputElement>("input:checked, input")?.focus();
  };
  const shut = () => {
    if (dialog.open) dialog.close();
  };
  button.addEventListener("click", open);
  close.addEventListener("click", shut);
  reset.addEventListener("click", () => {
    store.reset();
    status.textContent = "Settings reset to defaults.";
    reset.focus();
  });
  dialog.addEventListener("close", () => button.focus());
  // A click on the backdrop lands on the dialog itself, outside the sheet.
  dialog.addEventListener("click", (event) => {
    if (event.target === dialog) shut();
  });
  kit.onApply(() => {
    if (dialog.open) render();
  });

  host.append(button);
  document.body.append(dialog);
  return { button, dialog, open, close: shut };
}

function optionControl(
  option: WorkshopOption,
  s: Settings,
  name: string,
  set: (patch: Partial<Settings>) => void,
): HTMLElement {
  if (option.type === "toggle") {
    const input = el("input", { type: "checkbox", name });
    input.checked = s.options[option.id] === true;
    input.addEventListener("change", () => set({ options: { ...s.options, [option.id]: input.checked } }));
    return el(
      "label",
      { class: "kit-check" },
      input,
      el(
        "span",
        { class: "kit-check-body" },
        el("span", {}, option.label),
        option.hint ? el("span", { class: "kit-hint" }, option.hint) : null,
      ),
    );
  }
  const group = radioGroup(
    option.label,
    name,
    option.choices.map((choice) => ({ value: choice.value, label: choice.label })),
    String(s.options[option.id]),
    (value) => set({ options: { ...s.options, [option.id]: value } }),
    "kit-stack",
  );
  if (option.hint) group.append(el("p", { class: "kit-hint" }, option.hint));
  return group;
}
