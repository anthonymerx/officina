import { createHash } from "node:crypto";
import type { Plugin } from "vite";
import { bootScript } from "./boot";
import type { KitConfig } from "./settings";

/** Adds a script hash to a Content-Security-Policy value that restricts scripts. */
export function allowScript(policy: string, source: string): string {
  const directives = policy
    .split(";")
    .map((part) => part.trim())
    .filter(Boolean);
  const script = directives.findIndex((part) => /^script-src\s/i.test(part) || part === "script-src");
  if (script >= 0) {
    if (!directives[script]?.includes(source)) directives[script] = `${directives[script]} ${source}`;
  } else {
    const fallback = directives.find((part) => /^default-src\s/i.test(part));
    if (!fallback) return policy;
    directives.push(`script-src${fallback.slice("default-src".length)} ${source}`);
  }
  return directives.join("; ");
}

/**
 * Puts the pre-paint script into every HTML page right after <meta charset>,
 * and allows exactly that script in a Content-Security-Policy meta, if the page has one.
 */
export function workshopKit(config: KitConfig): Plugin {
  const code = bootScript(config);
  const hash = `'sha256-${createHash("sha256").update(code).digest("base64")}'`;
  const tag = `<script>${code}</script>`;
  return {
    name: "workshop-kit",
    transformIndexHtml: {
      order: "pre",
      handler(html) {
        let out = html.replace(
          /(<meta\s+http-equiv=["']Content-Security-Policy["']\s+content=")([^"]*)(")/i,
          (_all, start: string, policy: string, end: string) => start + allowScript(policy, hash) + end,
        );
        const charset = /<meta\s+charset=[^>]*>/i.exec(out);
        if (charset) {
          const at = charset.index + charset[0].length;
          out = out.slice(0, at) + tag + out.slice(at);
        } else {
          out = out.replace(/<head[^>]*>/i, (head) => head + tag);
        }
        return out;
      },
    },
  };
}
