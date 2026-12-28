// Runs server tests against the patched files: NAVO's own in tests/, or any of Paperclip's by path.
import fs from "node:fs";
import path from "node:path";
import { mergeConfig, type Plugin } from "vitest/config";
import upstream from "../../../server/vitest.config.ts";
import { COPIES, ROOT, applyPatches } from "./patches.mjs";

const copies = new Map(applyPatches().map((file) => [path.join(ROOT, file), path.join(COPIES, file)]));
const patched: Plugin = {
  name: "navo-server-patches",
  enforce: "pre",
  // Files in ui/navo/server use the packages Paperclip's server has.
  resolveId(source, importer) {
    return importer?.startsWith(import.meta.dirname) && /^[@a-z]/.test(source) ? this.resolve(source, path.join(ROOT, "server/src/index.ts"), { skipSelf: true }) : undefined;
  },
  load(id) {
    const copy = copies.get(id.split("?")[0]!);
    return copy ? fs.readFileSync(copy, "utf8") : undefined;
  },
  // Every test database gets NAVO's table too, as a started server does.
  transform(code, id) {
    if (!id.endsWith("packages/db/src/test-embedded-postgres.ts")) return undefined;
    const ready = "await applyPendingMigrations(connectionString);\n\n    return {";
    if (code.split(ready).length !== 2) throw new Error("Không tìm được chỗ chuẩn bị database cho test");
    return code.replace(ready, `await applyPendingMigrations(connectionString);
    const { createDb } = await import("./client.js");
    const { preparePersonalAgents } = await import(${JSON.stringify(path.join(import.meta.dirname, "src/personal-agents.ts"))});
    const navo = createDb(connectionString);
    try { await preparePersonalAgents(navo); } finally { await navo.$client.end(); }

    return {`);
  },
};

const config = mergeConfig(upstream, {
  root: path.join(ROOT, "server"),
  plugins: [patched],
  server: { fs: { allow: [ROOT] } },
});
// Set after the merge, which would add these to Paperclip's own list and run its whole suite.
config.test = { ...config.test, include: ["../ui/navo/server/tests/**/*.test.ts", ...(process.env.NAVO_TEST_PAPERCLIP ? ["src/**/*.test.ts"] : [])] };

export default config;
