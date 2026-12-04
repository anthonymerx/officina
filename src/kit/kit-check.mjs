#!/usr/bin/env node
// @ts-nocheck: a Node script, not page code; workshops that type-check JavaScript skip it.
// Fails when this vendored copy of the workshop kit differs from what
// .tools/kit_sync.py wrote: a file edited, missing or added by hand.
// Run as `npm run kit:check`. To change the kit, change showcases/workshop-kit and re-sync.
import { createHash } from "node:crypto";
import { readdirSync, readFileSync } from "node:fs";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";

const dir = dirname(fileURLToPath(import.meta.url));
let manifest;
try {
  manifest = JSON.parse(readFileSync(join(dir, "KIT.json"), "utf8"));
} catch (error) {
  console.error(`kit:check: cannot read src/kit/KIT.json (${error.message}). Re-run kit_sync.py.`);
  process.exit(1);
}
const problems = [];
for (const [name, expected] of Object.entries(manifest.files)) {
  let actual;
  try {
    actual = createHash("sha256")
      .update(readFileSync(join(dir, name)))
      .digest("hex");
  } catch {
    problems.push(`${name} is missing`);
    continue;
  }
  if (actual !== expected) problems.push(`${name} was changed by hand`);
}
for (const name of readdirSync(dir)) {
  if (name !== "KIT.json" && !Object.hasOwn(manifest.files, name))
    problems.push(`${name} is not part of the kit`);
}
if (problems.length) {
  console.error(
    `kit:check: src/kit differs from workshop-kit ${manifest.version} (${manifest.commit}):\n  ${problems.join("\n  ")}\n` +
      `Change the kit in showcases/workshop-kit, commit it, then run from the shelf root:\n  python3 .tools/kit_sync.py ${manifest.workshop}`,
  );
  process.exit(1);
}
console.log(
  `kit:check: src/kit matches workshop-kit ${manifest.version} (${manifest.commit}), ${Object.keys(manifest.files).length} files`,
);
