import fs from "node:fs";
import path from "node:path";
import type { Plugin } from "vite";

/**
 * File shadowing: `navo/overrides/<path>` replaces `ui/src/<path>` everywhere
 * Paperclip's own code imports it. Upstream files are never edited, so pulling
 * a new Paperclip version cannot conflict with NAVO.
 *
 * Inside an override, `@upstream/<path>` reaches the original file.
 */
const EXTENSIONS = [".tsx", ".ts", ".css"];

function walk(dir: string): string[] {
  if (!fs.existsSync(dir)) return [];
  return fs.readdirSync(dir, { withFileTypes: true }).flatMap((entry) => {
    const full = path.join(dir, entry.name);
    return entry.isDirectory() ? walk(full) : [full];
  });
}

export function listOverrides(navoDir: string): string[] {
  const root = path.join(navoDir, "overrides");
  return walk(root)
    .filter((file) => EXTENSIONS.includes(path.extname(file)))
    .map((file) => path.relative(root, file).split(path.sep).join("/"))
    .sort();
}

export function navoShadow({ navoDir, uiSrcDir }: { navoDir: string; uiSrcDir: string }): Plugin {
  const overridesDir = path.join(navoDir, "overrides");
  const overrides = new Set(listOverrides(navoDir));
  const stems = new Set([...overrides].map((rel) => path.basename(rel).replace(/\.[^.]+$/, "")));

  return {
    name: "navo-shadow",
    enforce: "pre",
    async resolveId(source, importer, options) {
      if (source.startsWith("@upstream/")) {
        return this.resolve(path.join(uiSrcDir, source.slice("@upstream/".length)), importer, {
          ...options,
          skipSelf: true,
        });
      }
      const stem = path.basename(source.split("?")[0]!).replace(/\.(tsx?|css)$/, "");
      if (!stems.has(stem)) return null;
      const resolved = await this.resolve(source, importer, { ...options, skipSelf: true });
      if (!resolved) return null;
      const file = resolved.id.split("?")[0]!;
      if (!file.startsWith(uiSrcDir + path.sep)) return null;
      const rel = path.relative(uiSrcDir, file).split(path.sep).join("/");
      if (!overrides.has(rel)) return null;
      const target = path.join(overridesDir, rel);
      // An override that imports its own upstream path by mistake must not loop.
      return importer === target ? resolved : target;
    },
  };
}
