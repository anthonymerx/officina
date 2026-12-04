import { el } from "./panel";

/** One workshop as officina's catalogue describes it. */
export interface ShelfEntry {
  readonly name: string;
  readonly label: string;
  readonly description: string;
  readonly url: string;
}

/** Written by .tools/kit_sync.py from officina's projects.json; never fetched at run time. */
export interface ShelfSnapshot {
  readonly officina: string;
  readonly self: ShelfEntry;
  readonly related: readonly ShelfEntry[];
}

const SVG = "http://www.w3.org/2000/svg";

/** Three spines on a shelf: the mark of Officina. */
function shelfGlyph(): SVGSVGElement {
  const svg = document.createElementNS(SVG, "svg");
  svg.setAttribute("viewBox", "0 0 20 20");
  svg.setAttribute("aria-hidden", "true");
  svg.setAttribute("class", "kit-shelf-glyph");
  for (const [x, y, w, h] of [
    [3, 4, 3, 12],
    [7, 6, 3, 10],
    [11.6, 3.6, 3, 12.6],
  ] as const) {
    const spine = document.createElementNS(SVG, "rect");
    spine.setAttribute("x", String(x));
    spine.setAttribute("y", String(y));
    spine.setAttribute("width", String(w));
    spine.setAttribute("height", String(h));
    if (x > 11) spine.setAttribute("transform", "rotate(12 13 16)");
    svg.append(spine);
  }
  const board = document.createElementNS(SVG, "rect");
  board.setAttribute("x", "1");
  board.setAttribute("y", "16.5");
  board.setAttribute("width", "18");
  board.setAttribute("height", "1.6");
  svg.append(board);
  return svg;
}

/** A small link that says the page is part of Officina. */
export function mountShelfMark(host: HTMLElement, shelf: ShelfSnapshot): HTMLAnchorElement {
  const mark = el(
    "a",
    { class: "kit-shelf-mark", href: shelf.officina },
    shelfGlyph(),
    el("span", {}, "Part of ", el("strong", {}, "Officina")),
  );
  host.append(mark);
  return mark;
}

/** Three related workshops, and the way to all of them. */
export function mountMoreWorkshops(host: HTMLElement, shelf: ShelfSnapshot): HTMLElement {
  const headingId = `kit-more-${shelf.self.name}`;
  const list = el("ul", { class: "kit-more-list" });
  for (const entry of shelf.related) {
    list.append(
      el(
        "li",
        {},
        el(
          "a",
          { href: entry.url },
          el("span", { class: "kit-more-name" }, entry.label),
          el("span", { class: "kit-more-desc" }, entry.description),
        ),
      ),
    );
  }
  const nav = el(
    "nav",
    { class: "kit-more", "aria-labelledby": headingId },
    el("h2", { id: headingId }, "More workshops"),
    list,
    el("p", { class: "kit-more-all" }, el("a", { href: shelf.officina }, "Every workshop in Officina")),
  );
  host.append(nav);
  return nav;
}

export interface FooterInfo {
  /** e.g. "PolyForm Noncommercial 1.0.0". */
  readonly licence: string;
  readonly repository: string;
  /** Where sources and credits are listed, e.g. the repo's THIRD_PARTY.md. */
  readonly sources: string;
  /** The language PRAVIEL teaches that this workshop reads, e.g. "Classical Chinese". */
  readonly language?: string;
}

/** The shelf's footer block: licence, source repository, sources and credits, PRAVIEL. */
export function mountFooter(host: HTMLElement, shelf: ShelfSnapshot, info: FooterInfo): HTMLElement {
  const repo = info.repository.replace(/\/$/, "");
  const praviel = `https://praviel.com/?ref=${encodeURIComponent(shelf.self.name)}`;
  const block = el(
    "div",
    { class: "kit-footer" },
    el(
      "ul",
      { class: "kit-footer-links" },
      el("li", {}, "Licence: ", el("a", { href: `${repo}/blob/main/LICENSE` }, info.licence)),
      el("li", {}, el("a", { href: repo }, "Source code")),
      el("li", {}, el("a", { href: info.sources }, "Sources and credits")),
    ),
    info.language
      ? el(
          "p",
          { class: "kit-praviel" },
          el("a", { href: praviel }, "PRAVIEL"),
          ` teaches ${info.language} as a living, spoken language.`,
        )
      : null,
  );
  host.append(block);
  return block;
}
