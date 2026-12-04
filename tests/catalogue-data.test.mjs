import assert from "node:assert/strict";
import { readFile } from "node:fs/promises";
import test from "node:test";
import { checkComplete, parseCatalogue } from "../src/catalogue.ts";

const actual = JSON.parse(await readFile(new URL("../public/projects.json", import.meta.url), "utf8"));
const athens = { name: "Athens", region: "Greece and Asia Minor", lat: 37.97, lon: 23.73 };
const work = {
  title: "Prior Analytics",
  language: "grc",
  place: athens,
  period: { start: -350, end: -322, circa: true },
};
const ancient = {
  name: "horos",
  description: "A logic workshop.",
  tagline: "Find the counterexample",
  group: "Ancient world",
  repoUrl: "https://github.com/example/horos",
  demoUrl: null,
  thumbnail: "thumbs/horos.webp",
  status: "published",
  sources: [work],
  languages: ["grc"],
  subjects: ["logic"],
};
const tool = {
  ...ancient,
  name: "lint",
  group: "Developer tools",
  sources: undefined,
  languages: undefined,
  subjects: undefined,
  kinds: ["CLI"],
  package: { registry: "npm", url: "https://www.npmjs.com/package/lint", name: "lint" },
  install: "npx lint",
};
const parse = (entries) => parseCatalogue(JSON.parse(JSON.stringify(entries)));

test("every published and upcoming record carries the front hall's data", () => {
  checkComplete(parseCatalogue(actual));
  const groups = new Set(actual.map((p) => p.group));
  assert.deepEqual([...groups].sort(), [
    "AI engineering",
    "Ancient world",
    "Developer tools",
    "Games",
    "Language practice",
  ]);
  assert.equal(actual.find((p) => p.name === "tonemirror").group, "Language practice");
});

test("every ancient source has a place on the map or a region, and a period", () => {
  for (const project of actual.filter((p) => p.group === "Ancient world")) {
    for (const source of project.sources) {
      assert.ok(source.place.region, project.name);
      assert.ok(source.period.start <= source.period.end, project.name);
    }
  }
});

test("a complete ancient record and a complete tool record pass", () => {
  checkComplete(parse([ancient, tool]));
});

test("the build-time check names what is missing", () => {
  assert.throws(
    () => checkComplete(parse([{ ...ancient, tagline: undefined }])),
    /horos.tagline is required/,
  );
  assert.throws(
    () => checkComplete(parse([{ ...ancient, subjects: undefined }])),
    /needs sources, languages and subjects/,
  );
  assert.throws(() => checkComplete(parse([{ ...ancient, sources: [] }])), /must say why in its note/);
  checkComplete(parse([{ ...ancient, sources: [], note: "A modern instrument." }]));
  assert.throws(() => checkComplete(parse([{ ...tool, kinds: undefined }])), /needs kinds/);
  assert.throws(
    () => checkComplete(parse([{ ...tool, install: undefined }])),
    /package name and install command/,
  );
  assert.throws(() => checkComplete(parse([{ ...tool, group: "Misc" }])), /not a known group/);
});

test("malformed values are refused at the fetch boundary", () => {
  const withWork = (change) => parse([{ ...ancient, sources: [{ ...work, ...change }] }]);
  assert.throws(() => withWork({ period: { start: 0, end: 10, circa: true } }), /without a year 0/);
  assert.throws(() => withWork({ period: { start: 10, end: -10, circa: true } }), /ends before it starts/);
  assert.throws(() => withWork({ place: { ...athens, lat: 137 } }), /impossible latitude/);
  assert.throws(
    () => withWork({ place: { name: "Athens", region: "Greece and Asia Minor", lat: 37 } }),
    /both latitude and longitude/,
  );
  assert.throws(() => withWork({ place: { ...athens, region: "Atlantis" } }), /region must be one of/);
  assert.throws(() => withWork({ language: "xx" }), /language must be one of/);
  assert.throws(() => parse([{ ...ancient, subjects: ["logic", "logic"] }]), /must not repeat/);
  assert.throws(() => parse([{ ...ancient, subjects: ["cooking"] }]), /subjects must be one of/);
  assert.throws(() => parse([{ ...ancient, tagline: "x".repeat(61) }]), /at most 60 characters/);
  assert.throws(() => parse([{ ...ancient, tagline: ancient.description }]), /not the description/);
  assert.throws(() => parse([{ ...tool, kinds: ["plugin"] }]), /kinds must be one of/);
});
