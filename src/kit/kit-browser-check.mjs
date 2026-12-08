#!/usr/bin/env node
// @ts-nocheck: a Node script, not page code; workshops that type-check JavaScript skip it.
// The workshop kit's integration check, run in a workshop after its build:
//   node src/kit/kit-browser-check.mjs [page.html ...]     (default: index.html)
// Serves dist/ with vite preview and checks, in Chromium, on each page: the Settings
// button and panel by keyboard alone, Dark applied before the first paint after a
// reload, text size, reading layers, motion, reset, axe (no serious or critical
// violation on the panel, or on the whole page in Light and Dark), the panel at
// 375 px, and keyboard parity for every kit draggable on the page. SHOTS=<dir> also saves screenshots at 1440 and 390 px in Light and Dark.
import { spawn } from "node:child_process";
import { existsSync, mkdirSync, readFileSync } from "node:fs";
import { join } from "node:path";
import AxeBuilder from "@axe-core/playwright";
import { chromium } from "playwright";

const pkg = JSON.parse(readFileSync("package.json", "utf8"));
const base = pkg.homepage ? new URL(pkg.homepage).pathname : "/";
const pages = process.argv.slice(2).length ? process.argv.slice(2) : ["index.html"];
const SHOTS = process.env.SHOTS;
// The build's output directory, for a workshop whose vite outDir is not dist/.
const DIST = process.env.KIT_DIST ?? "dist";
if (!existsSync(`${DIST}/index.html`)) {
  console.error(`kit browser check: build first (${DIST}/index.html is missing)`);
  process.exit(1);
}

let failures = 0;
const expect = (ok, message) => {
  if (ok) return;
  failures++;
  console.error(`  FAIL ${message}`);
};

async function serve() {
  let port = 4800 + ([...pkg.name].reduce((a, c) => a + c.charCodeAt(0), 0) % 100);
  for (let attempt = 0; attempt < 10; attempt++, port++) {
    const server = spawn(
      "npx",
      ["vite", "preview", "--host", "127.0.0.1", "--port", String(port), "--strictPort"],
      {
        stdio: "ignore",
        detached: true,
      },
    );
    const url = `http://127.0.0.1:${port}${base}`;
    for (let i = 0; i < 75 && server.exitCode === null; i++) {
      try {
        if ((await fetch(url)).ok) return { server, url };
      } catch {}
      await new Promise((r) => setTimeout(r, 200));
    }
    try {
      process.kill(-server.pid);
    } catch {}
  }
  throw new Error("vite preview did not start on any port tried");
}

const attr = (page, name) => page.evaluate((n) => document.documentElement.getAttribute(n), name);
const activeIs = (page, selector) =>
  page.evaluate((s) => document.activeElement?.matches(s) ?? false, selector);
const settle = (page) =>
  page.evaluate(() => {
    const sheet = document.querySelector(".kit-settings-sheet");
    const done = Promise.all((sheet?.getAnimations() ?? []).map((a) => a.finished.catch(() => {})));
    return Promise.race([done, new Promise((r) => setTimeout(r, 2000))]).then(() => {});
  });

async function axe(page, label, include) {
  const builder = new AxeBuilder({ page });
  if (include) builder.include(include);
  const result = await builder.analyze();
  const bad = result.violations.filter((v) => v.impact === "serious" || v.impact === "critical");
  for (const v of bad)
    console.error(
      `    ${v.id}: ${v.nodes
        .map((n) => n.target.join(" "))
        .slice(0, 4)
        .join(" | ")}`,
    );
  expect(bad.length === 0, `${label}: axe ${bad.map((v) => `${v.id} (${v.nodes.length})`).join(", ")}`);
}

async function check(browser, url, file) {
  const label = file === "index.html" ? base : base + file;
  console.log(label);
  const context = await browser.newContext({
    viewport: { width: 1440, height: 900 },
    colorScheme: "light",
    reducedMotion: "no-preference",
  });
  await context.addInitScript(() => {
    new MutationObserver((_records, observer) => {
      if (!document.body) return;
      const el = document.documentElement;
      window.__kitFirstPaint = {
        theme: el.getAttribute("data-theme"),
        hide: el.getAttribute("data-kit-hide"),
      };
      observer.disconnect();
    }).observe(document, { childList: true, subtree: true });
  });
  const page = await context.newPage();
  const errors = [];
  page.on("pageerror", (e) => errors.push(e.message));
  const target = file === "index.html" ? url : url + file;
  await page.goto(target);
  const shot = async (name) => {
    if (SHOTS) await page.screenshot({ path: join(SHOTS, `${file.replace(/\.html$/, "")}-${name}.png`) });
  };

  const button = page.locator(".kit-settings-button");
  const hasSettings = (await button.count()) > 0;
  if (!hasSettings) {
    // A page that uses kit modules before it adopts Settings: check what it has.
    console.log("  (no Settings on this page yet: checking its draggables)");
    await axe(page, "whole page");
  } else {
    expect((await attr(page, "data-theme")) === "light", "System follows a light device");
    expect(
      (await page.evaluate(() => window.__kitFirstPaint?.theme)) === "light",
      "the theme is set before the body",
    );
    expect((await button.count()) === 1, "one Settings button");
    expect((await button.textContent())?.trim() === "Settings", "the button is labelled Settings");
    // Pages that carry the shelf strip carry the Officina mark too (officina itself has neither).
    if ((await page.locator(".kit-more").count()) > 0)
      expect((await page.locator(".kit-shelf-mark").count()) === 1, "the Officina mark is on the page");
    await axe(page, "whole page, light");
    await shot("1440-light");

    // Keyboard alone.
    await button.focus();
    await page.keyboard.press("Enter");
    await settle(page);
    expect(
      await page.evaluate(() => document.querySelector("dialog.kit-settings")?.open === true),
      "Enter opens Settings",
    );
    expect(await activeIs(page, ".kit-settings input[value=system]"), "focus moves to the chosen theme");
    await page.keyboard.press("ArrowRight");
    await page.keyboard.press("ArrowRight");
    expect((await attr(page, "data-theme")) === "dark", "arrow keys choose Dark");
    await axe(page, "panel, dark", ".kit-settings");
    await page.keyboard.press("Escape");
    expect(await activeIs(page, ".kit-settings-button"), "Escape closes Settings and returns focus");

    await page.reload();
    expect(
      (await page.evaluate(() => window.__kitFirstPaint?.theme)) === "dark",
      "after a reload Dark is painted first",
    );
    await axe(page, "whole page, dark");
    await shot("1440-dark");

    await button.click();
    await settle(page);
    const before = await page.evaluate(() => parseFloat(getComputedStyle(document.documentElement).fontSize));
    await page.click(".kit-settings label[title=Largest] >> nth=0");
    const after = await page.evaluate(() => parseFloat(getComputedStyle(document.documentElement).fontSize));
    expect(
      Math.abs(after / before - 1.25) < 0.01,
      `Largest text scales the root by 1.25 (${before} -> ${after})`,
    );
    await page.click(".kit-settings label[title=Standard] >> nth=0");

    const layer = await page.evaluate(
      () => document.querySelector(".kit-settings input[type=checkbox][value]")?.value,
    );
    if (layer) {
      const marked = page.locator(`[data-kit-layer~="${layer}"]`);
      const visibleBefore = (await marked.count()) > 0 && (await marked.first().isVisible());
      await page.click(`.kit-settings label:has(input[value="${layer}"])`);
      expect((await attr(page, "data-kit-hide")) === layer, `hiding ${layer} is recorded`);
      if (visibleBefore) expect(!(await marked.first().isVisible()), `hiding ${layer} hides it on the page`);
      await page.reload();
      expect(
        (await page.evaluate(() => window.__kitFirstPaint?.hide)) === layer,
        `${layer} stays hidden from the first paint`,
      );
      await button.click();
      await settle(page);
    }

    await page.click(".kit-settings label:has(input[value=reduced])");
    expect((await attr(page, "data-motion")) === "reduced", "Reduced motion applies");
    await page.click(".kit-reset");
    expect((await attr(page, "data-theme")) === "light", "Reset to defaults returns to System");
    expect((await attr(page, "data-kit-hide")) === null, "Reset shows every layer");
    await axe(page, "panel, light", ".kit-settings");
    await page.keyboard.press("Escape");
  }
  // Every kit draggable on the page: keyboard parity, from its ends.
  for (const knob of await page.locator("[data-kit-drag]").all()) {
    if (!(await knob.isVisible())) continue;
    const name = await knob.getAttribute("aria-label");
    await knob.focus();
    if ((await knob.getAttribute("role")) === "slider") {
      await page.keyboard.press("End");
      const max = await knob.getAttribute("aria-valuemax");
      expect((await knob.getAttribute("aria-valuenow")) === max, `${name}: End reaches ${max}`);
      await page.keyboard.press("Home");
      const min = await knob.getAttribute("aria-valuemin");
      expect((await knob.getAttribute("aria-valuenow")) === min, `${name}: Home reaches ${min}`);
      await page.keyboard.press("ArrowRight");
      expect((await knob.getAttribute("aria-valuenow")) !== min, `${name}: an arrow key moves it`);
      expect(!!(await knob.getAttribute("aria-valuetext")), `${name}: it says its value in words`);
    } else {
      await page.keyboard.press("ArrowRight");
      expect((await knob.getAttribute("aria-label")) !== name, `${name}: an arrow key moves it`);
    }
  }
  if ((await page.locator("[data-kit-drag]").count()) > 0) await axe(page, "page with its draggables");

  for (const scheme of hasSettings ? ["light", "dark"] : []) {
    await page.emulateMedia({ colorScheme: scheme });
    await page.setViewportSize({ width: 375, height: 760 });
    expect(
      await page.evaluate(() => document.documentElement.scrollWidth <= 375),
      `375 px ${scheme}: no horizontal scroll`,
    );
    await button.click();
    await settle(page);
    const box = await page.locator(".kit-settings-sheet").boundingBox();
    expect(box && box.x >= 0 && box.x + box.width <= 375.5, `375 px ${scheme}: the panel fits`);
    if (SHOTS) {
      await page.setViewportSize({ width: 390, height: 844 });
      await settle(page);
      await shot(`390-${scheme}-panel`);
      await page.keyboard.press("Escape");
      await page.evaluate(() => window.scrollTo(0, 0));
      await shot(`390-${scheme}`);
    } else await page.keyboard.press("Escape");
  }
  expect(errors.length === 0, `no page errors: ${errors.join(" | ")}`);
  await context.close();
}

const { server, url } = await serve();
const browser = await chromium.launch();
try {
  if (SHOTS) mkdirSync(SHOTS, { recursive: true });
  for (const file of pages) await check(browser, url, file);
} finally {
  await browser.close();
  try {
    process.kill(-server.pid);
  } catch {}
}
if (failures) {
  console.error(`kit browser check: ${failures} failed`);
  process.exit(1);
}
console.log("kit browser check: passed");
