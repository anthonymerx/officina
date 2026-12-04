export interface Workshop {
  id: string;
  title: string;
  url: string;
  reviewUrl: string;
  searchTerms: string[];
  /** What the visitor can actually do in this workshop. */
  summary?: string;
  thumbnail?: string;
}

/** The fixed subject list for the ancient wing's filters. */
export const SUBJECTS = [
  "geometry",
  "arithmetic",
  "astronomy",
  "time",
  "music",
  "architecture",
  "engineering",
  "law",
  "logic",
  "language",
] as const;
export type Subject = (typeof SUBJECTS)[number];

/** Languages of the source text a workshop shows, as ISO 639-3 codes, with their English and own-script names. */
export const LANGUAGES = {
  grc: { english: "Ancient Greek", native: "Ἑλληνική" },
  la: { english: "Latin", native: "Latina" },
  sa: { english: "Sanskrit", native: "संस्कृतम्" },
  lzh: { english: "Classical Chinese", native: "文言" },
  // Akkadian and Egyptian names are given in transliteration, not in cuneiform or hieroglyphs.
  akk: { english: "Akkadian", native: "lišānum akkadītum" },
  egy: { english: "Egyptian", native: "r n kmt" },
  got: { english: "Gothic", native: "𐌲𐌿𐍄𐌹𐍃𐌺" },
  de: { english: "German", native: "Deutsch" },
} as const;
export type Language = keyof typeof LANGUAGES;

/** Regions for the phone journey and for sources whose exact place is not known. */
export const REGIONS = [
  "Egypt",
  "Mesopotamia",
  "Greece and Asia Minor",
  "Italy",
  "India",
  "China",
  "Europe",
] as const;
export type Region = (typeof REGIONS)[number];

export const KINDS = ["CLI", "library", "web app", "Space"] as const;
export type Kind = (typeof KINDS)[number];

/** Where a text or object belongs. Coordinates are omitted when only the region is known. */
export interface Place {
  name: string;
  region: Region;
  lat?: number;
  lon?: number;
}

/** Years, negative for BCE (1 BCE is -1; there is no year 0). */
export interface Period {
  start: number;
  end: number;
  circa: boolean;
}

/** A source a workshop reads: what it is, where and when it belongs. */
export interface SourceWork {
  author?: string;
  title: string;
  passage?: string;
  language: Language;
  place: Place;
  period: Period;
  /** Disputes, conventional dates the repository does not state, later witnesses. */
  note?: string;
}

export interface Project {
  name: string;
  description: string;
  group: string;
  repoUrl: string;
  demoUrl: string | null;
  spaceUrl?: string;
  /** Where the tool installs from, once it is on a registry: shown as a link named after the registry. */
  package?: { registry: "PyPI" | "npm" | "crates.io"; url: string; name?: string };
  thumbnail: string;
  status: "published" | "soon";
  /** What the tool found when it was run on real, public data: one sentence, and where the study is. */
  study?: { finding: string; url: string };
  /** Source words and lesson names that need not all fit in the card description. */
  searchTerms?: string[];
  /** Specific readers surfaced when their title or source terms match a search. */
  workshops?: Workshop[];
  /** At most 60 characters, different from the description. Required by the build-time check. */
  tagline?: string;
  /** Ancient world: the source works shown, the languages of their text, and the subjects taught. */
  sources?: SourceWork[];
  languages?: Language[];
  subjects?: Subject[];
  /** Why an ancient-world entry has no source work (a modern instrument), or other context. */
  note?: string;
  /** Tools: what form they take, and the command that installs them, if any. */
  kinds?: Kind[];
  install?: string;
}

/** Display order for groups - anything not listed sorts after, alphabetically. */
export const GROUP_ORDER = [
  "Ancient world",
  "AI engineering",
  "Developer tools",
  "Games",
  "Language practice",
] as const;

/** Groups whose entries are tools: they carry kinds and install commands rather than source works. */
export const TOOL_GROUPS = ["AI engineering", "Developer tools", "Games", "Language practice"] as const;
