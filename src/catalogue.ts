import type { Kind, Language, Period, Place, Project, SourceWork, Subject, Workshop } from "./types.ts";
import { GROUP_ORDER, KINDS, LANGUAGES, REGIONS, SUBJECTS, TOOL_GROUPS } from "./types.ts";

function record(value: unknown, field: string): Record<string, unknown> {
  if (!value || typeof value !== "object" || Array.isArray(value)) {
    throw new Error(`${field} must be an object`);
  }
  return value as Record<string, unknown>;
}

function text(value: unknown, field: string): string {
  if (typeof value !== "string" || !value.trim()) {
    throw new Error(`${field} must be a nonempty string`);
  }
  return value;
}

function link(value: unknown, field: string): string {
  const result = text(value, field);
  const url = new URL(result);
  if (url.protocol !== "https:" || url.username || url.password || result !== result.trim()) {
    throw new Error(`${field} must be an HTTPS URL without credentials`);
  }
  return result;
}

function terms(value: unknown, field: string): string[] {
  if (!Array.isArray(value) || value.length > 24) {
    throw new Error(`${field} must be an array of at most 24 terms`);
  }
  const seen = new Set<string>();
  return value.map((value: unknown) => {
    const term = text(value, field);
    if (term !== term.trim() || term.length > 80 || seen.has(searchable(term))) {
      throw new Error(`${field} must contain unique trimmed terms of at most 80 characters`);
    }
    seen.add(searchable(term));
    return term;
  });
}

function workshops(value: unknown, field: string): Workshop[] {
  if (!Array.isArray(value) || value.length > 12) {
    throw new Error(`${field} must be an array of at most 12 workshops`);
  }
  const ids = new Set<string>();
  return value.map((item: unknown) => {
    const entry = record(item, field);
    const id = text(entry.id, `${field}.id`);
    if (!/^[a-z][a-z0-9-]{0,39}$/.test(id) || ids.has(id)) {
      throw new Error(`${field}.id must be a unique lowercase identifier of at most 40 characters`);
    }
    ids.add(id);
    const title = text(entry.title, `${field}.title`);
    if (title !== title.trim() || title.length > 90) {
      throw new Error(`${field}.title must be trimmed and at most 90 characters`);
    }
    const searchTerms = terms(entry.searchTerms, `${field}.searchTerms`);
    if (!searchTerms.length) throw new Error(`${field}.searchTerms must identify the workshop`);
    const workshop: Workshop = {
      id,
      title,
      url: link(entry.url, `${field}.url`),
      reviewUrl: link(entry.reviewUrl, `${field}.reviewUrl`),
      searchTerms,
    };
    if (entry.summary !== undefined) {
      const summary = text(entry.summary, `${field}.summary`);
      if (summary !== summary.trim() || summary.length > 320)
        throw new Error(`${field}.summary must be trimmed and at most 320 characters`);
      workshop.summary = summary;
    }
    if (entry.thumbnail !== undefined) {
      const thumbnail = text(entry.thumbnail, `${field}.thumbnail`);
      if (!/^thumbs\/(?:[\w-]+\/)*[\w-]+\.(?:webp|png|jpe?g|avif)$/.test(thumbnail))
        throw new Error(`${field}.thumbnail must be an image path under thumbs/`);
      workshop.thumbnail = thumbnail;
    }
    return workshop;
  });
}

function oneOf<T extends string>(value: unknown, allowed: readonly T[], field: string): T {
  if (typeof value !== "string" || !allowed.includes(value as T)) {
    throw new Error(`${field} must be one of: ${allowed.join(", ")}`);
  }
  return value as T;
}

function listOf<T extends string>(value: unknown, allowed: readonly T[], field: string): T[] {
  if (!Array.isArray(value)) throw new Error(`${field} must be an array`);
  const result = value.map((item) => oneOf(item, allowed, field));
  if (new Set(result).size !== result.length) throw new Error(`${field} must not repeat a value`);
  return result;
}

function year(value: unknown, field: string): number {
  if (!Number.isInteger(value) || value === 0 || Math.abs(value as number) > 3000) {
    throw new Error(`${field} must be a whole year between -3000 and 3000, without a year 0`);
  }
  return value as number;
}

function place(value: unknown, field: string): Place {
  const entry = record(value, field);
  const result: Place = {
    name: text(entry.name, `${field}.name`),
    region: oneOf(entry.region, REGIONS, `${field}.region`),
  };
  if ((entry.lat === undefined) !== (entry.lon === undefined)) {
    throw new Error(`${field} must give both latitude and longitude, or neither`);
  }
  if (entry.lat !== undefined) {
    const { lat, lon } = entry;
    if (typeof lat !== "number" || typeof lon !== "number" || Math.abs(lat) > 90 || Math.abs(lon) > 180) {
      throw new Error(`${field} has an impossible latitude or longitude`);
    }
    result.lat = lat;
    result.lon = lon;
  }
  return result;
}

function period(value: unknown, field: string): Period {
  const entry = record(value, field);
  const start = year(entry.start, `${field}.start`);
  const end = year(entry.end, `${field}.end`);
  if (end < start) throw new Error(`${field} ends before it starts`);
  if (typeof entry.circa !== "boolean") throw new Error(`${field}.circa must be true or false`);
  return { start, end, circa: entry.circa };
}

function sourceWorks(value: unknown, field: string): SourceWork[] {
  if (!Array.isArray(value) || value.length > 8)
    throw new Error(`${field} must be an array of at most 8 works`);
  return value.map((item: unknown, index) => {
    const at = `${field}[${index}]`;
    const entry = record(item, at);
    const work: SourceWork = {
      title: text(entry.title, `${at}.title`),
      language: oneOf(entry.language, Object.keys(LANGUAGES) as Language[], `${at}.language`),
      place: place(entry.place, `${at}.place`),
      period: period(entry.period, `${at}.period`),
    };
    if (entry.author !== undefined) work.author = text(entry.author, `${at}.author`);
    if (entry.passage !== undefined) work.passage = text(entry.passage, `${at}.passage`);
    if (entry.note !== undefined) work.note = text(entry.note, `${at}.note`);
    return work;
  });
}

/**
 * The build-time check: fields the front hall depends on must be present, not merely well formed.
 * At the fetch boundary they stay optional, so an older catalogue still renders.
 */
export function checkComplete(projects: readonly Project[]): void {
  for (const project of projects) {
    const { name } = project;
    if (!project.tagline) throw new Error(`${name}.tagline is required`);
    if (project.group === "Ancient world") {
      if (!project.sources || !project.languages || !project.subjects?.length) {
        throw new Error(`${name} is in the ancient world and needs sources, languages and subjects`);
      }
      if (!project.sources.length && !project.note) {
        throw new Error(`${name} has no source work and must say why in its note`);
      }
    } else if ((TOOL_GROUPS as readonly string[]).includes(project.group)) {
      if (!project.kinds?.length) throw new Error(`${name} is a tool and needs kinds`);
      if (project.package && (!project.package.name || !project.install)) {
        throw new Error(`${name} is on a registry and needs its package name and install command`);
      }
    } else {
      throw new Error(`${name}.group is not a known group: ${project.group}`);
    }
  }
}

/** Validate both at build time and at the fetch boundary; TypeScript cannot check JSON. */
export function parseCatalogue(value: unknown): Project[] {
  if (!Array.isArray(value)) throw new Error("The catalogue must be an array");
  const names = new Set<string>();
  return value.map((item: unknown, index) => {
    const entry = record(item, `Project ${index + 1}`);
    const name = text(entry.name, "name");
    const key = name.trim().toLowerCase();
    if (names.has(key)) throw new Error(`Duplicate project name: ${name}`);
    names.add(key);
    const thumbnail = text(entry.thumbnail, `${name}.thumbnail`);
    // Restrict image paths to files in thumbs, with no traversal or URL schemes.
    if (!/^thumbs\/(?:[\w-]+\/)*[\w-]+\.(?:webp|png|jpe?g|avif)$/.test(thumbnail)) {
      throw new Error(`${name}.thumbnail must be an image path under thumbs/`);
    }
    if (entry.status !== "published" && entry.status !== "soon") {
      throw new Error(`${name}.status must be published or soon`);
    }
    const project: Project = {
      name,
      description: text(entry.description, `${name}.description`),
      group: text(entry.group, `${name}.group`),
      repoUrl: link(entry.repoUrl, `${name}.repoUrl`),
      demoUrl: entry.demoUrl === null ? null : link(entry.demoUrl, `${name}.demoUrl`),
      thumbnail,
      status: entry.status,
    };
    if (entry.spaceUrl !== undefined) {
      project.spaceUrl = link(entry.spaceUrl, `${name}.spaceUrl`);
    }
    if (entry.package !== undefined) {
      const pkg = record(entry.package, `${name}.package`);
      if (pkg.registry !== "PyPI" && pkg.registry !== "npm" && pkg.registry !== "crates.io") {
        throw new Error(`${name}.package.registry must be PyPI, npm, or crates.io`);
      }
      project.package = { registry: pkg.registry, url: link(pkg.url, `${name}.package.url`) };
      if (pkg.name !== undefined) project.package.name = text(pkg.name, `${name}.package.name`);
    }
    if (entry.study !== undefined) {
      const study = record(entry.study, `${name}.study`);
      const finding = text(study.finding, `${name}.study.finding`);
      // One sentence on a card, not a paragraph.
      if (finding.length > 160) throw new Error(`${name}.study.finding must be at most 160 characters`);
      project.study = { finding, url: link(study.url, `${name}.study.url`) };
    }
    if (entry.searchTerms !== undefined) {
      project.searchTerms = terms(entry.searchTerms, `${name}.searchTerms`);
    }
    if (entry.workshops !== undefined) {
      project.workshops = workshops(entry.workshops, `${name}.workshops`);
    }
    if (entry.tagline !== undefined) {
      const tagline = text(entry.tagline, `${name}.tagline`);
      if (tagline !== tagline.trim() || tagline.length > 60 || tagline === project.description) {
        throw new Error(`${name}.tagline must be trimmed, at most 60 characters and not the description`);
      }
      project.tagline = tagline;
    }
    if (entry.sources !== undefined) project.sources = sourceWorks(entry.sources, `${name}.sources`);
    if (entry.languages !== undefined) {
      project.languages = listOf(entry.languages, Object.keys(LANGUAGES) as Language[], `${name}.languages`);
    }
    if (entry.subjects !== undefined) {
      project.subjects = listOf<Subject>(entry.subjects, SUBJECTS, `${name}.subjects`);
      if (!project.subjects.length) throw new Error(`${name}.subjects must name at least one subject`);
    }
    if (entry.note !== undefined) project.note = text(entry.note, `${name}.note`);
    if (entry.kinds !== undefined) project.kinds = listOf<Kind>(entry.kinds, KINDS, `${name}.kinds`);
    if (entry.install !== undefined) project.install = text(entry.install, `${name}.install`);
    return project;
  });
}

export function groupNames(projects: readonly Project[]): string[] {
  return [...new Set(projects.filter((p) => p.status === "published").map((p) => p.group))].sort((a, b) => {
    const ia = GROUP_ORDER.indexOf(a as (typeof GROUP_ORDER)[number]);
    const ib = GROUP_ORDER.indexOf(b as (typeof GROUP_ORDER)[number]);
    if (ia === -1 && ib === -1) return a.localeCompare(b);
    if (ia === -1) return 1;
    if (ib === -1) return -1;
    return ia - ib;
  });
}

function searchable(value: string): string {
  return value.normalize("NFKD").replace(/\p{M}/gu, "").toLowerCase();
}

/** Every search word must match; the audience filter narrows those results further. */
export function filterProjects(projects: readonly Project[], query = "", group = ""): Project[] {
  const words = searchable(query).trim().split(/\s+/).filter(Boolean);
  return projects.filter((project) => {
    if (project.status !== "published" || (group && project.group !== group)) return false;
    const haystack = searchable(
      [
        project.name,
        project.description,
        project.group,
        project.package?.registry ?? "",
        project.study?.finding ?? "",
        ...(project.searchTerms ?? []),
        ...(project.workshops?.flatMap((w) => [w.title, w.summary ?? "", ...w.searchTerms]) ?? []),
      ].join(" "),
    );
    return words.every((word) => haystack.includes(word));
  });
}

/** Match one actual reader, without letting aliases from another room stand in for it. */
export function matchingWorkshops(project: Project, query: string): Workshop[] {
  const words = searchable(query).trim().split(/\s+/).filter(Boolean);
  if (!words.length || project.status !== "published") return [];
  const context = searchable(`${project.name} ${project.group}`);
  return (project.workshops ?? []).filter((workshop) => {
    const haystack = searchable([workshop.title, workshop.summary ?? "", ...workshop.searchTerms].join(" "));
    return (
      words.some((word) => haystack.includes(word)) &&
      words.every((word) => context.includes(word) || haystack.includes(word))
    );
  });
}
