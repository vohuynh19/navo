// Loaded before Paperclip's server (see startServer in scripts/lib.mjs). Gives Node the patched copy of each file that has one.
import fs from "node:fs";
import { registerHooks } from "node:module";
import path from "node:path";
import { fileURLToPath, pathToFileURL } from "node:url";
import { COPIES, ROOT, patchedFiles } from "./patches.mjs";

const copies = new Map(patchedFiles().map((file) => [path.join(ROOT, file), path.join(COPIES, file)]));
const own = pathToFileURL(path.join(import.meta.dirname, "src")).href + "/";
/** NAVO's own server files use the packages Paperclip's server has. */
const server = pathToFileURL(path.join(ROOT, "server/src/index.ts")).href;

registerHooks({
  resolve(specifier, context, next) {
    const bare = !/^(\.|\/|file:|node:|data:)/.test(specifier);
    return next(specifier, bare && context.parentURL?.startsWith(own) ? { ...context, parentURL: server } : context);
  },
  load(url, context, next) {
    const loaded = next(url, context);
    const copy = url.startsWith("file:") && copies.get(fileURLToPath(url.split(/[?#]/)[0]));
    return copy ? { ...loaded, source: fs.readFileSync(copy, "utf8") } : loaded;
  },
});
